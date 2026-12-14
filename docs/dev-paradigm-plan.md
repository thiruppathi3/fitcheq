# Plan: Clean-code dev paradigm + visual flow maps with visual diffs (v5)

Status: v5, decisions agreed. Phase 0b (tool spike) done. Next step: Phase 1 (module skeleton and contracts), on your go.

## Decisions (agreed for v5)
| # | Question | Decision |
| --- | --- | --- |
| 1 | Top of the map | **Actor-first** (lens A). Layer = node colour (lens D). Entity = filter (lens E). Feature and entry-point lenses come free from tags |
| 2 | Feature list (section 4.5) | Accepted as the **first cut**. We refine it per feature as each is migrated |
| 3 | Pilot flows | **Sign in** and **Record payment** |
| 4 | Spike first? | **Done** (the research notes were removed from the repo once the decision was made). Result: **build `flowdelta`**; borrow test reach per step, sticky PR comment, artifact-by-default publishing, next/previous-change keys |
| 5 | Lint strictness | **Warnings** first, in the flow folder only. Promote to errors after the pilot validation (Phase 8) |
| 6 | Packaging | **`packages/flowdelta/` inside this repo** for the pilot. Extract to its own repo in Phase 9 |
| 7 | Name and licence | Working name **`flowdelta`**, **MIT** licence. Check npm/GitHub name clashes before Phase 9; rename then if needed |
| 8 | Language scope | **TypeScript/JavaScript only** for v1. Document the adapter interface for other languages |

**Maps are committed, and kept fresh (changed in v5.1).** `<name>.flow.json` and its page `<name>.map.html` live in `docs/flowdelta/` so the team never rebuilds them. `flowdelta check` compares each node's hash with the current code and fails on stale steps; it runs in CI, in an optional git pre-commit hook (`.githooks/pre-commit`; **opt-in**, installed only by `npm run flowdelta:hooks` / `setup --hooks`, and not enabled in this repository), and through the `flowdelta-sync` skill (`.claude/skills/flowdelta-sync`). Per-PR diff pages are not committed (git-ignored `.flowdelta/`). Nodes show the code's own method names; the human label and description and the code snippet (read at render time) are in the details pane.

Phases and deliverables below are unchanged; these decisions fill in the open choices. Section 10 is kept as the record of the questions.

Changes from v3 (your feedback): everything is built as a **separate, pluggable, project-agnostic module** (section 1.1) that Fitcheq merely consumes as the pilot, so it can later be published as an open-source package, a Claude skill and a review agent. Fitcheq-specific names move into a config file.

Earlier changes: v3 = horizontal curved mind map for map and diff, plus the actor → feature → flow → step hierarchy (section 4); v2 = split by function not line, before/after diff, tool survey.

## 1. Context

**Problem.** Features grow into long methods that mix several steps. Reviewers (people and AI agents) read a line diff and rebuild the flow in their head.

**Idea.**
1. Write code as a readable set of **functional units** (steps). A top-level function reads like the spec and only calls named steps.
2. **Generate a click-to-expand mind map from the code**, organised from the application down to a step, so it can't drift.
3. On every PR, show a **before/after mind-map diff** that points at the exact node where the change makes the flow deviate.

**Outcome.** Faster, more reliable reviews for people and AI agents (the AI gets the same structure as JSON).

### 1.1 Design goal: a portable, pluggable module (working name `flowdelta`; final name TBD)

The tool is built as if it were already a separate open-source project that Fitcheq happens to use. Rules that keep it extractable:

1. **Own folder, own package.** `packages/flowdelta/` with its own `package.json`, `README`, `LICENSE`, tests and version. Nothing outside it imports from it except through its public CLI/API, and **it imports nothing from Fitcheq** (a CI check greps for `fitcheq`/`supabase` inside the folder and fails).
2. **Fitcheq-specific knowledge lives only in config**, `flowdelta.config.json` at the repo root: source globs, the actor list (Owner/Trainer/Member/Operator), layer names, entity names, feature vocabulary, base branch. Section 4.5's feature list is *Fitcheq's config*, not part of the tool.
3. **Language-neutral core, language adapters.** The tool is four parts with versioned contracts between them:

```
 ┌───────────┐  flow.json (v1 schema)  ┌──────────┐  diff.json (v1)  ┌───────────┐
 │ Extractor │ ──────────────────────▶ │  Differ  │ ───────────────▶ │ Renderer  │ (HTML mind map)
 │ (adapter) │   language-neutral      │ (core)   │                  │ (core)    │
 └───────────┘                         └──────────┘                  └───────────┘
   TypeScript adapter first (ts-morph); later Python, Go, Java… as separate adapters
```
   The **flow.json schema is the product's real contract**: any adapter that emits it gets the diff and the mind map for free. Tags live in ordinary doc comments (`@flow`, `@step`…), so they work in any language.
4. **Four ways to consume it, one engine**:

| Delivery | What it is | Used by |
| --- | --- | --- |
| **CLI + npm package** (`flowdelta init / extract / diff / render / lint`) | The engine | Developers, CI |
| **GitHub Action** (`uses: …/flowdelta-action`) | Wraps the CLI: extract base + head, diff, upload artifact, post the PR comment | Any repo on GitHub |
| **Claude Code skill** (`flowdelta-author`) | Teaches an agent the paradigm: how to split into steps, name them, add tags, run `flowdelta lint`, and open the map | Writing new features |
| **Review agent / skill** (`flowdelta-review`) | Reads `diff.json`, reviews each deviation first, checks the paradigm rules, then the line diff | Pull-request review |

5. **Integration steps for any project** (this is what the README will say, and what we validate by following it on Fitcheq exactly):
   1. `npm i -D flowdelta` then `npx flowdelta init` (writes `flowdelta.config.json`, a PR template snippet and the CI workflow).
   2. Set source globs, actors, layers and entities in the config.
   3. Tag flow entry points (`@flow`, `@feature`, `@actor`, `@trigger`) and key steps (`@step`).
   4. `npx flowdelta lint` and `npx flowdelta render` to see the map locally.
   5. Add the Action; PRs now get the before/after diff.
   6. (Optional) install the skills so agents write and review in the same paradigm.
6. **Plug-in points** (all optional, configured in `flowdelta.config.json`): custom extractor adapter, custom lens (grouping rule), custom lint rule, custom node colours/theme, custom link builder (GitHub, GitLab, local path).
7. **Extraction day checklist** (kept up to date as we go): no Fitcheq strings in the folder; its tests pass with only its own fixtures; README integration steps verified on a clean sample repo; semantic versioning and a changelog from the first release; licence chosen (MIT suggested) after you confirm.

**Where it sits in this repo during the pilot:** `packages/flowdelta/` (tool) · `flowdelta.config.json` (Fitcheq's config) · `docs/` (Fitcheq's guide that points to the tool's README) · the pilot's tagged code in `native/src/...`. Moving to its own repo later is "copy the folder and its history".

## 2. What already exists

### 2.1 In this repo
| Item | Finding |
| --- | --- |
| App code | `native/src` (Expo / React Native / TypeScript). Pure logic in `native/src/lib` and `native/src/data` |
| Logic style | Mostly small helpers, but `paidState()` mixes date maths and labels, `consistency()` is one block, and `PaySheet.tsx` / `FeeSheet.tsx` keep save logic inside the component |
| Natural entry points | Routes in `native/src/app/(staff)` and `(member)`, `login.tsx`, ~25 action sheets in `native/src/sheets/` (`MemberSheet`, `PaySheet`, `TrainerSheet`, `WeighSheet`…), and the admin Edge Function actions `create_user / reset_password / set_active / update_user / remove_user` in `supabase/functions/fitcheq-admin-users/index.ts` |
| Lint | `native/eslint.config.js` only extends `eslint-config-expo`. No complexity / length / naming rules |
| CI | `.github/workflows/test.yml`: typecheck, lint, jest, web build, smoke test. Natural home for a flow job |
| Installed | `typescript` only. No graph libraries. No `CLAUDE.md` or dev guide |
| Process | Main is PR-only, so a PR-time visual diff fits |

### 2.2 Outside tools for "see code flow" and "see the change as a graph"
I searched for these. Most are **small, recent community projects**; I have not run any of them and have not checked their quality or licences.

| Tool | What it does | Closest to your need? |
| --- | --- | --- |
| [graph-diff](https://github.com/007vasy/graph-diff) | Reviews a PR as a **3D call-graph diff**: added / changed / removed functions, what calls them, test reach. GitHub Action or local | Closest for PR review. 3D, not mind map or before/after |
| [cograph](https://github.com/thraenbe/cograph) | VS Code extension (TS, JS, Python, Java, C++). **Version Control view shows a PR as a call graph**, with added/removed/changed functions and edges ([PR #78](https://github.com/thraenbe/cograph/pull/78)) | Good for a dev in the IDE. Not a shareable page |
| [CallSight](https://marketplace.visualstudio.com/items?itemName=devricky.callsight) | VS Code interactive call-flow diagram (TS, JS, Python, Go); filters to diff-affected flows; npm core `@codeflow-map/core` | Good map, basic diff |
| [PR Call Map](https://github.com/nergnezor/github-call-map) | Browser panel on GitHub PRs: click a function in the diff to see callers and callees | Neighbours only, misses indirect calls |
| [flowdiff](https://github.com/PavelGuzenfeld/flowdiff) | LSP call graph of changed symbols plus a before/after runtime trace | Behaviour diff, heavier setup |
| [CallDiff](https://baeseokjae.github.io/posts/calldiff-function-call-stack-diffs-2026/) | tree-sitter diff of call stacks across commits (mentions `codiff`, aimed at coding agents) | Good for the machine-readable side |
| [typescript-call-graph](https://www.npmjs.com/package/typescript-call-graph), [ts-call-graph](https://github.com/Yo-mah-Ya/ts-call-graph), [Crabviz](https://www.github.com/chanhx/crabviz) | Function call graph (DOT/SVG, interactive) from TS | Maps only, no diff, noisy |
| [typescript-graph](https://github.com/ysk8hori/typescript-graph), madge, dependency-cruiser | File/module dependency graphs | Wrong level (files) |
| [CodeSee](https://www.codesee.io/codebase-maps) (Maps, Review Maps) | Auto-generated maps plus PR review maps | Current status unclear to me; don't depend on it |
| Mermaid, D2, React Flow, markmap | Diagram / mind-map **rendering** | Rendering only; we'd feed the data. markmap is the nearest to a mind map |

**Gaps all share, against your requirements:**
1. They draw the **raw call graph**, so it is noisy. None lets us declare "these are the functional steps".
2. None organises by **actor → feature → flow from an event entry point**.
3. None shows **before/after mind maps with the deviation point highlighted**.
4. None is a one-file page a reviewer opens from a PR comment with AI-readable JSON alongside.

**Recommendation.** A **1-day spike (Phase 0b)**: run graph-diff and cograph on this repo and a sample flow. If one covers enough, adopt it for the call-graph part. Otherwise build a thin tool ourselves: `ts-morph` for extraction and a static HTML page for the mind map.

## 3. The paradigm (coding rules)

Written once as `docs/CLEAN_FLOW_GUIDE.md` (humans) and `CLAUDE.md` (AI agents).

1. **Split by function, not by line.** A *step* is one **business capability** with its own reason to change, its own inputs/outputs, and testable alone (`calculatePlatformFee`, `applyDiscounts`), never `multiply` or `round`.
2. **Split when** any one holds: different reason to change, different data in/out, reused elsewhere, testable alone, or it can't be described in one sentence without "and".
3. **Don't split** one-liners, formatters, guard clauses, loop bodies that only make sense in their parent. Keep inline or as private helpers.
4. **Orchestrator vs step.** An orchestrator calls steps in order and does no maths of its own. A step does one job, with private helpers if needed.
5. **The map shows only tagged steps.** Private helpers fold into their step, so readable splitting never adds map noise.
6. **Names: verb + noun, what not how.** No `handle`, `process`, `doStuff`, `data`, `tmp`.
7. **Pure first.** Business rules take inputs, return a result. Database, network, UI at the edges.
8. **Size ceilings** (lint): ≤ 30 lines per function, ≤ 4 params, nesting ≤ 3, ≤ 8 steps per orchestrator.
9. **Money in paise integers**, as the app already does (`inr(paise)` in `native/src/lib/format.ts`).

```ts
/** @flow Add price for a cart  @feature Checkout  @actor Member  @trigger tap "Place order" */
export function calculateCartPrice(cart: Cart): PriceBreakdown {
  const subtotal = calculateItemsSubtotal(cart.items);
  const taxes    = calculateTaxes(subtotal, cart.taxRates);
  const platform = calculatePlatformFee(subtotal);
  const delivery = calculateDeliveryCharge(cart);
  const extras   = calculateAdditionalFees(cart);
  const discount = applyDiscounts(subtotal, cart.coupons);
  return buildPriceBreakdown({ subtotal, taxes, platform, delivery, extras, discount });
}
/** @step Platform fee — tiered % of subtotal, capped  @layer business */
export function calculatePlatformFee(subtotal: number): number { /* tiers + cap stay inside */ }
```

## 4. How to organise the whole application (the hierarchy)

### 4.1 Levels (your idea: steps → flow → feature)
```
Application  (Fitcheq)
 └─ Actor      who starts it        Owner · Trainer · Member · Operator · System
     └─ Feature   a business capability = a collection of flows      "Sign in", "Members", "Fees & payments"
         └─ Flow      ONE entry-point event → ONE outcome            "Add new member"
             └─ Step      one functional unit (what the map shows)   "Validate phone"
                 └─ Sub-step   optional detail inside a step        (on demand only)
```
- **A flow always starts at an event (the entry point) and ends at an outcome** (landing screen, saved record, message sent, error shown).
- **A feature is a named collection of flows.** A flow belongs to exactly one feature (its owner) but can be *linked* from others.
- **Flows can call flows.** "Sign in" ends by *handing over* to "Open home screen". Shown as a **portal node** ("→ Home screen ▸") you click to jump to that flow. This keeps each flow short and avoids duplicating subtrees.

### 4.2 Entry-point types (the "event" a flow starts from)
| Trigger type | Example in Fitcheq | Where it is in code |
| --- | --- | --- |
| **UI tap** | Tap "Sign in"; tap "Add member"; tap "Record payment" | handlers in `screens/*`, `sheets/*` |
| **Screen / route open** | Open Fees tab; open Today | `native/src/app/(staff)/*`, `(member)/*` |
| **Scheduled / time based** | (future) payment reminder, overdue marking | none yet |
| **Deep link / external** | WhatsApp "we missed you" link, login link from `links.ts` | `lib/links.ts`, `lib/format.ts waLink` |
| **Server action** | `create_user`, `reset_password`, `set_active`, `update_user`, `remove_user` | `supabase/functions/fitcheq-admin-users` |
| **Operator command** | `npm run onboard:owner`, `contract:update` | `scripts/` |
| **Database rule** | Row-level security checks, login hardening | `supabase/migrations/*` |

### 4.3 Example: Sign in (your example) as one flow
```
[Tap "Sign in"]  ← entry (UI tap)
  ╰─ Check form on device (layer: client)
       ├─ phone/password missing → Show error ⛔ (outcome)
       ╰─ ok → Sign in with server (layer: auth) → Load session & role (layer: data)
                   ├─ wrong credentials / switched off → Show error ⛔
                   ╰─ ok → Open home screen for role (portal → "Home: Owner/Trainer/Member")
```
Branches (if/else) appear as **labelled curves** ("missing", "ok"). Outcomes are end nodes (✔ success, ⛔ error), so a reviewer sees every exit of the flow.

### 4.4 Ways to segregate the application: ideas (pick one primary, others become "lenses")
Every flow and step is tagged once; the page offers several views of the same data.

| Lens | Question it answers | Top of the mind map | Best for |
| --- | --- | --- | --- |
| **A. By actor** (recommended default) | "What can an Owner / Trainer / Member do?" | Fitcheq → Owner → Features → Flows | Product reviews; mirrors the README's role list |
| **B. By feature** | "Everything about Fees & payments" | Fitcheq → Feature → Flows | Developers working on one area |
| **C. By entry point** | "What happens when this button/route/action fires?" | Entry list (tap/route/action…) → Flow | Debugging, tracing a user report |
| **D. By layer** | "Where does validation / business logic / data happen?" | A flow with steps coloured by layer: UI · client check · auth · business rule · API · database/RLS | Security and architecture reviews |
| **E. By data entity** | "Which flows create or change a *Member* / *Payment* / *Plan*?" | Entity → flows that read/write it | Impact analysis ("what breaks if I change Payment?") |

**Suggested default:** lens **A** to navigate, lens **D** as node colours inside every flow, lens **E** as an extra search/filter ("show flows touching Payment"). **B** and **C** are free once tags exist.

### 4.5 Proposed first cut of Fitcheq's features (this is Fitcheq's *config content*, not part of the tool; from the code that exists today, to be confirmed by you)
| Feature | Actors | Example flows (entry point → outcome) | Code today |
| --- | --- | --- | --- |
| **Sign in & account** | all | Sign in; change password; reset password (owner resets a user); sign out | `LoginScreen`, `auth/auth.ts`, `ChangePasswordSheet`, `ResetPasswordSheet`, `session/Session.tsx` |
| **People** (members & trainers) | Owner, Trainer | Add member; edit member; remove member; paste-import members; add trainer; switch a login off; share credentials | `MemberSheet`, `PasteSheet`, `RemoveSheet`, `TrainerSheet`, `CredentialsSheet`, admin function |
| **Fees & payments** | Owner | Set fee plans; record a payment; send payment reminder; compute paid / due / overdue state | `FeeSheet`, `PaySheet`, `PaymentReminderSheet`, `paidState` |
| **Workouts & diet plans** | Trainer, Owner | Build a member's day; copy day; fill from template; manage template library | `WorkoutSheet`, `CopyDaySheet`, `FillSheet`, `templates`, `library`, `lib/plan.ts` |
| **Daily follow-up** (member) | Member | Tick meal had/skip; mark workout done/skipped; log weight | member `TodayScreen`, `WeighSheet`, `BodySheet` |
| **Attendance & re-engagement** | Trainer | See away clients; send "we missed you"; consistency score | `MissedSheet`, `lib/consistency.ts` |
| **Performance & overview** | Owner | Business overview; trainer performance; client performance | `OverviewScreen`, `tperf`, `cperf` |
| **Gym setup** | Owner | Opening hours; facilities; gym profile | `FacilitySheet`, `FacilitiesScreen`, `GymProfileScreen`, `lib/hours.ts` |
| **Events & messages** | Owner | Create event; post notice; messages | `EventSheet`, `NoticeSheet`, `MessagesScreen` |
| **Platform operations** | Operator | Onboard a gym owner; reset owner password; contract check | `scripts/onboard-owner.mjs`, `supabase/contract` |

### 4.6 Tags (generic syntax; the *allowed values* for actor, layer and entity come from `flowdelta.config.json`; all optional except `@flow` + `@trigger`)
```
/** @flow  <label>  @feature <name>  @actor <Owner|Trainer|Member|Operator|System>
 *         @trigger <tap|route|action|schedule|link|command|db> "<text>"
 *         @touches <Entity, Entity> */          // on the flow entry
/** @step <label>  @layer <ui|client|auth|business|api|db>  @outcome <ok|error> */   // on steps
/** @links  Home screen */                          // flow-to-flow portal
```
The extractor **checks** the tags: a flow without a trigger, a feature with no flows, or a step reachable from no flow are reported.

## 5. The mind-map visuals

### 5.1 Pipeline (code is the single source of truth)
```
 source (TS)                 flow.json                 flow-map.html
┌─────────────────┐ extract ┌───────────────┐ render ┌──────────────────┐
│ @flow @step tags│ ──────▶ │ nodes, order, │ ─────▶ │ horizontal       │
│ in TSDoc        │ ts-morph│ tags, hash    │ static │ curved mind map  │
└─────────────────┘         └───────────────┘  HTML  └──────────────────┘
      base.json (main) ─┐
      head.json (PR)  ──┴─▶ diff.json ─▶ before/after mind-map diff
```
Per node: id (qualified name), label, description, file:line, order, tags, **body hash** (ignores whitespace and comments). Renderer: one self-contained HTML (no server, no CDN), SVG with cubic-Bézier curves, pan/zoom.

### 5.2 Map view (template): root on the left, grows to the right, curved connectors
```
                                            ╭──── Check form on device ──╮
                                            │                            ├─ missing ──── ⛔ Show error
 Fitcheq ──╮                 ╭─ Sign in ────┤                            ╰─ ok ──╮
           │                 │              ╰──── Sign in with server ◂─ (auth)  │
           ├── Owner ───╮    │                         │                        │
           │            ├────┼─ Add new member ▸       ├─ wrong credentials ─ ⛔ Show error
           ├── Trainer ─╯    │                         ╰─ ok ───── Load session & role ──── Open home ▸ (portal)
           │                 ╰─ Record payment ▸
           ╰── Member  ▸
   Level:  Application      Actor      Feature ▸ Flow          Steps (left→right = order)           Outcomes
   ▸ collapsed (badge = hidden nodes)   ▾ expanded   click a node: expand + side panel (what / file:line / layer / tests)
```
- **Expands horizontally**: each click reveals the next level to the right; only the clicked branch opens, the rest stays collapsed. Pan and zoom; "fit to view"; minimap for large flows.
- **Colour = layer** (lens D); **shape = node kind** (entry ◖, step ▭, branch ◇, outcome ●, portal ⤴). Lens switch and "filter by entity" in the top bar.

### 5.3 Diff view (template): before on top, after below, both as curved mind maps
```
┌─ BEFORE (main) ───────────────────────────────────────────────────────────────┐
│ [Tap Record payment]──╮                                                       │
│        ⚠ ancestor     ╰─ Validate amount ─── Find member's plan ─── Save payment ─── Update paid-till ─── ● Saved
├─ AFTER (PR #42) ──────────────────────────────────────────────────────────────┤
│ [Tap Record payment]──╮                                  ┌─ ＋ Apply late fee ──╮   (green, thick curve)
│        ⚠ ancestor     ╰─ Validate amount ─── Find member's plan ─╯  ◀ deviation ╰─ Save payment ─ ✎ Update paid-till ─ ● Saved
├───────────────────────────────────────────────────────────────────────────────┤
│ Deviations: ① Record payment › Find member's plan → Apply late fee (added)    │
│             ② Record payment › Update paid-till (changed)                      │
│ [◀ prev] [next ▶]  [Re-root here]  [Show unchanged]  [Line diff for this node]│
└───────────────────────────────────────────────────────────────────────────────┘
```
- **Two stacked panes with identical layout and synchronised pan/zoom**, so a node sits in the same place in both. Top = base, bottom = head.
- **Deviation point** = the shallowest node whose child list or own code differs. The curve path root → deviation is drawn **thick and highlighted in both panes**, so you see exactly where the flows part. Beyond it, the changed sub-flow is shown in detail.
- **Unchanged branches collapse into a pill** ("6 unchanged steps ▸"), so the curves that matter stand out.
- **Re-root here** redraws both panes starting at the selected node with a breadcrumb back.
- **Markers use colour + symbol** (accessibility): `＋` green added, `－` red dashed removed (ghost in the *before* pane), `✎` amber own code changed, `↔` blue moved/re-ordered, `⚠` purple ancestor of a change.
- Clicking a changed node opens that function's **line diff** (before/after) in the side panel and a link to the file in the PR. Visual diff is the front door, line diff the detail.
- Header: `Record payment: +1 added · 1 changed · 12 unchanged`. Also shows **feature-level impact**: "this PR touches 2 flows in Fees & payments and 1 in People", using the hierarchy in section 4.

### 5.4 Output for AI reviewers
`diff.json`: `{feature, flow, path[], change, testReach, before:{file,line,hash}, after:{file,line,hash}}` per deviation (`testReach` = whether any test reaches the step, idea from the spike), uploaded with the HTML and summarised in a PR comment. `CLAUDE.md` tells review agents to read it first, review each deviation, and flag rule breaks from section 3.

## 6. Enforcement
1. **ESLint** preset shipped by the package, enabled in `native/eslint.config.js`, scoped to the flow folder first: `complexity`, `max-lines-per-function` (30), `max-params` (4), `max-depth` (3), naming rules banning vague names.
2. **Flow lint** (extractor): `@flow` without `@trigger`/`@feature`/`@actor`; orchestrator doing arithmetic itself; cycles; > 8 direct steps; step without a test importing it (warning); flow with no outcome.
3. **CI job `flowdelta`** in `test.yml`: extract base (`origin/main`) and head, diff, render, upload artifact, one PR comment (summary + link). The diff is informational; flow lint can fail.
4. **PR template**: "Flows touched", "Flow diff link", "Rule exceptions and why".

## 7. Rollout (each phase its own PR; main is PR-only)
| Phase | Deliverable | Done when |
| --- | --- | --- |
| **0a. Agree** | Plan iterated and approved, incl. the feature list in 4.5 | You say go |
| **0b. Tool spike (1 day)** | Run graph-diff and cograph on this repo; decision recorded in this plan; the notes were removed afterwards | Adopt vs build decided |
| **1. Module skeleton + contracts** | `packages/flowdelta/` with package.json, README, LICENSE placeholder, **flow.json and diff.json v1 JSON schemas**, config schema, the "no Fitcheq strings" CI check. `flowdelta.config.json` for Fitcheq | Empty module builds and its checks run in CI |
| **2. Guide + rules** (guide, `CLAUDE.md` pointer and ESLint rules done; the rules look at tagged functions, not a `native/src/flows/` folder) | Tool-neutral guide in `packages/flowdelta/docs/PARADIGM.md` (tag reference, split rules); Fitcheq's `CLAUDE.md` points to it; lint rules (ESLint presets shipped by the package) as warnings in `native/src/flows/` | New code linted; old untouched |
| **3. Pilot flows** (Record payment refactored and tagged; Sign in tagged, its committed map is now extracted from the code) | Two flows in the paradigm: **Sign in** (small, your example) and **Record payment** (real logic: `paidState`, `PaySheet.save`) | Behaviour identical; tests + smoke pass |
| **4. TS extractor + map** (extractor done and run on Record payment; the hand-mapped maps are still the committed ones) | TypeScript adapter (ts-morph) → `flow.json`; renderer → `flow-map.html` (`npx flowdelta render`), actor/feature/flow hierarchy, lenses A + D | Pilot flows open as an expandable curved mind map |
| **5. Before/after diff** (command done: `npm run flowdelta:diff -- --base <ref>`; PR comment and CI are Phase 6) | `npx flowdelta diff --base main`, stacked panes, deviation path, re-root | Fixture pairs give correct markers and deviation points |
| **6. CI + PR comment** | `flowdelta` job (then the reusable GitHub Action), artifact, PR comment, PR template | A real PR shows the visual diff link |
| **7. Skills** (written, installed and tried once on a small Record payment change; test reach now comes from coverage) | `flowdelta-author` and `flowdelta-review` skills, tried on real Fitcheq changes | An agent writes a new flow and reviews a PR using the map |
| **8. Pilot validation** | Use on real Fitcheq PRs for a few weeks; collect what hurt; follow the README on a clean sample repo to prove portability | Your go/no-go to extract |
| **9. Extract and publish** | Copy to its own repo, pick name and licence, publish npm package + Action + skills | Out of this repo |
| **Ongoing: expand** | Migrate other Fitcheq features in the PR that next changes each; add lenses C and E | Gradual; no big-bang refactor |

## 8. Suggestions
1. **Entry-point first**: nothing is a flow without a trigger and an outcome. This stops "flows" becoming vague groupings.
2. **Keep flows short (≤ ~12 steps)**; link to other flows via portals rather than nesting.
3. **Tag at the entry only**; steps inherit the flow's feature and actor.
4. **Hosting**: CI artifact + PR comment first; GitHub Pages "current map of main" later.
5. **Later**: map Supabase RLS rules and Edge Function actions as flows (the contract check already snapshots the schema); AI-written "what changed" line per deviation, reviewed by the author.

## 9. Risks
- **Static analysis can't see dynamic calls** (React event wiring, callbacks in objects). Mitigate by tagging the entry (`@trigger`) explicitly and allowing `@calls`.
- **Bad boundaries** (too coarse hides detail, too fine is noisy). Mitigate with the capability rule, review, and expanding a step to its helpers on click.
- **Moved vs removed+added ambiguity.** Match by qualified name, then by body hash.
- **Branches in a tree layout** (shared outcomes). Mitigate with repeated outcome nodes and portals rather than crossing curves.
- **Young outside tools.** No hard dependency; the spike decides.

## 10. Questions (all answered, see Decisions at the top)
1. Is the **actor-first** default (lens A) right, or do you prefer **feature-first**? (They differ only at the top two levels.)
2. Does the feature list in 4.5 match how you think about Fitcheq? What would you rename, merge or add?
3. Pilot: **Sign in + Record payment** (suggested), or a different pair?
4. Spike first (Phase 0b) or go straight to building our own?
5. Lint strictness: **warnings** first (suggested) or errors from day one in the flow folder?
6. Packaging: `packages/flowdelta/` inside this repo for the pilot (suggested), or a separate private repo from day one? (Separate repo is cleaner but slower to iterate with the pilot.)
7. Name for the tool (working name `flowdelta`; it may clash with existing npm names, to be checked) and licence (MIT suggested)?
8. Should the first public version support only TypeScript/JavaScript (suggested) with the adapter interface documented for others?

## 11. Verification (when implemented)
- **Portability checks**: the module's tests run using only its own fixtures; the CI grep proves no Fitcheq strings; the integration steps in section 1.1 are run on a clean throwaway sample repo and must work without edits to the tool.
- **Schema checks**: flow.json and diff.json are validated against their v1 schemas in every test, so an adapter or renderer change can't silently break the contract.
- Extractor tests on fixture TS: tags, hierarchy, hidden helpers, portals, cycles, missing triggers.
- Diff tests on fixture pairs: add, remove, change, move, rename, nested deviation, no change.
- Render check: open `flow-map.html` in headless Chrome (like `smoke:web`), expand nodes, jump through deviations, screenshot both panes.
- `npm test` and `cd native && npm run typecheck && npm run lint && npm test`: the pilot refactor changes no behaviour.
- Throwaway PR changing the pilot flow: the PR comment and deviation path point at the right nodes.

Sources: tool findings from web search (links inline in section 2.2).
