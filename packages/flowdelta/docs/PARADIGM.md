# The flowdelta paradigm

How to write code so that a person can review it as a flow, not as a pile of lines. This guide is tool-neutral: the examples are from an imaginary shop, and the rules apply to any project and, as far as the tags go, any language.

**Status.** The rules and tags below are the v1 convention. The TypeScript extractor (`scripts/extract.mjs`) reads them and writes a `flow.json`. Maps can also still be written by hand; `flowdelta check` keeps either kind fresh.

## Why

A line diff shows what text changed. A reviewer (a person, or an agent checking another agent's work) really wants to know: *did the behaviour of this flow change, and where?* The paradigm makes that answerable:

1. Write code as small, named **functional steps**. A top-level function reads like the specification and only calls those steps.
2. Describe each flow once, from the **event that starts it** to its **outcomes**, so a map of it can be drawn and compared before and after.

## The rules

### 1. Split by capability, not by line
A **step** is one business capability: it has its own reason to change, its own inputs and outputs, and can be tested alone. `calculatePlatformFee` is a step. `multiply` and `round` are not.

Split when any one of these holds:
- it has a different reason to change from the code around it;
- it takes different data in or gives different data out;
- it is reused somewhere else;
- it can be tested alone;
- you cannot describe it in one sentence without the word "and".

Do **not** split:
- one-liners and formatters;
- guard clauses;
- loop bodies that only make sense inside their parent.

Keep these inline, or as private helpers inside the step. Many tiny functions make a noisy map, and they make the code harder to read too.

### 2. Orchestrator and step
- An **orchestrator** calls steps in order and does no work of its own: no arithmetic, no database or network calls, no formatting.
- A **step** does one job. It may use private helpers.
- The map shows only tagged steps. Private helpers fold into their step, so readable code never makes the map noisier.

```ts
/** @flow Price a cart  @feature Checkout  @actor Shopper  @trigger tap "Place order"  @touches Cart, Order */
export function priceCart(cart: Cart): PriceBreakdown {
  const subtotal = calculateItemsSubtotal(cart.items);
  const taxes    = calculateTaxes(subtotal, cart.taxRates);
  const platform = calculatePlatformFee(subtotal);
  const discount = applyDiscounts(subtotal, cart.coupons);
  return buildPriceBreakdown({ subtotal, taxes, platform, discount });
}

/** @step Platform fee  @layer business   A tiered percentage of the subtotal, capped. */
export function calculatePlatformFee(subtotal: number): number { /* tiers and the cap stay inside */ }
```

### 3. Names are a verb and a noun: what, not how
`calculateTaxes`, `checkPaymentForm`, `suggestPayment`. Not `handle`, `process`, `doStuff`, `data`, `tmp`. The name is what the map shows on the node, so it must read well on its own.

### 4. Pure first
Business rules take inputs and return a result. Keep the database, network and screen at the edges, so each rule can be tested without them. If a step must do input/output, make that its only job.

### 5. Size ceilings
Targets for every function: at most 30 lines, 4 parameters, nesting depth 3. At most 8 steps in one orchestrator. These are guidance: the ESLint preset (see [Lint](#lint)) reports them as warnings, never as errors. The line, parameter and depth ceilings apply to `@step` functions; a `@flow` entry in a UI app is often a whole component, so it is not held to the line ceiling.

### 6. Money
Keep money as whole numbers of the smallest unit (cents, paise), never as floating point.

## The hierarchy

```
Application
 └─ Actor      who starts it             Shopper · Admin · System
     └─ Feature   a named set of flows   "Checkout"
         └─ Flow      one event → its outcomes     "Price a cart"
             └─ Step      one functional unit       "Calculate taxes"
```

- A flow **starts at an event** and **ends at outcomes** (a screen opens, a record is saved, a message is shown). Every exit is drawn, including the error ones.
- A flow belongs to one feature. Another flow can be **linked** to it with a portal, so flows stay short and nothing is drawn twice.
- Keep a flow to about 12 steps. If it grows longer, it is probably two flows joined by a portal.
- The event is the *trigger*: a tap, opening a screen, a server action, a schedule, a link, a command, a database rule.

Which actors, layers, entities and features exist is **your project's** choice, set in `flowdelta.config.json`. The tool does not know any of them in advance.

How to read the pictures (shapes, colours, controls): [VIEWER.md](VIEWER.md).

## The tags

Tags go in an ordinary doc comment directly above the code. A tag's value runs until **two or more spaces**, the next `@`, or the end of the line, so several tags can share a line. Free text that is not a tag is the description shown in the details pane.

**On the entry of a flow:**

```
/** @flow <label>  @feature <name>  @actor <actor>  @trigger <type> "<text>"  @touches <Entity, Entity> */
```

| Tag | Meaning | Required |
| --- | --- | --- |
| `@flow` | The flow's name | yes |
| `@trigger` | The event that starts it: `tap`, `route`, `action`, `schedule`, `link`, `command`, `db`, and the text the person sees | yes |
| `@feature` | The feature it belongs to | yes |
| `@actor` | Who starts it. Several actors (`@actor Owner, Trainer`) give one flow for each, with the same steps except those marked `@for` | yes |
| `@touches` | The data it reads or changes | no |

**On a step:**

```
/** @step <label>  @layer <layer>  @outcome <ok|error> */
```

| Tag | Meaning | Required |
| --- | --- | --- |
| `@step` | What the step does, in words a reviewer would use | yes |
| `@layer` | Where it happens (for example `ui`, `client`, `auth`, `business`, `api`, `db`); the allowed values are in the config | no |
| `@outcome` | Marks a step as an end of the flow | no |
| `@links` | On a step: continue in another flow (a portal) | no |

Steps inherit the flow's feature and actor. Tag the entry once; do not repeat it.

**Inside a function body**, for what the call order cannot show. One `//` line, after the code or on its own line. On its own line it applies to the next line of code, or to the line above it when the next line only closes a block (`}`, `} catch`):

```
if (!cart.items.length) return show('Your cart is empty'); // @outcome error Say the cart is empty  @when cart is empty
// @calls refreshLists                       a step reached by wiring the code cannot show
// @links Show a receipt                     continue in another flow (a portal), by its label or id
```

| Tag | Meaning |
| --- | --- |
| `@outcome ok|error <label>` | An exit of the flow, at that line |
| `@when <text>` | The text on the curve leading to it |
| `@calls a, b` | Steps (by function name) reached here by wiring the code cannot show. If two functions share a name, write `folder/file.ts#name` |
| `@links <flow>` | A portal to another flow |
| `@for <actor, actor>` | Keep this exit or call to the named actors' flows only (for a flow shared by several actors) |

**What the extractor builds.** A flow's steps are the tagged functions its body calls, in the order they appear (calls inside nested functions count), and the same again inside each step. Outcomes and portals sit among them in line order. A step may also be a `const f = useCallback(fn, deps)`, and a call through an import alias is followed. Not read in v1: calls written `obj.method()`.

**Test reach** comes from a coverage report (see the module README); an exit is judged on the last statement on its line.

## Review checklist (for a person or an agent)

1. **Open the diff view first** and read the deviations, before reading any lines.
2. For each added, removed, changed or moved step, ask: is the new flow what was asked for?
3. Check **every exit**: did a new branch get an outcome? Is the error case shown to the person?
4. Check the **test flag** on each changed step. An untested step that changed is the first place to look.
5. Only then read the line diff for the steps that changed.
6. Rule breaks to flag: an orchestrator doing work itself, a vague name, a step doing two jobs, a flow with no trigger or no outcome, a step with no test.

## Writing and changing a flow

1. Write the code as an orchestrator and steps (rules 1 to 4). Run the tests.
2. Add the tags.
3. Update the flow's map. **A map written by the extractor is regenerated, never edited**: run `extract.mjs --write-map <file> --only <flow id prefix>` (add `--coverage` to keep the test flags); `flowdelta check` reports it as drift if you forget. A hand-written map is edited: fix each step's `source`, then run `flowdelta sync`, and review each step that `check` reports as stale before accepting its new hash. Never accept hashes without looking: that would hide a real change.
4. Commit the code and the map together.

## What this does not cover

- Calls made at run time, such as event wiring and callbacks stored in objects, cannot be found by reading the code. The entry's `@trigger` states them in words instead.
- Only the languages that have an extractor are read automatically. The map format itself is language-neutral.

## Lint
The module ships ESLint rules (`eslint/index.cjs`, no dependencies) that look only at functions whose doc comment carries a flowdelta tag, so untagged code is never touched and no special folder is needed.

| Rule | Reports |
| --- | --- |
| `flowdelta/step-size` | a `@step` function longer than `maxFunctionLines` lines of code (blank and comment-only lines do not count), with more than `maxParams` parameters, or nested deeper than `maxDepth` (an `else if` does not nest) |
| `flowdelta/step-name` | a `@step` or `@flow` function whose name matches one of `bannedNames` (regular expressions, such as `^handle[A-Z]?`) |

The limits come from the `lint` section of `flowdelta.config.json`, so the guide, the extractor and ESLint agree. In a flat ESLint config:

```js
const flowdelta = require('<path to the module>/eslint/index.cjs');
const { lint } = require('./flowdelta.config.json');
module.exports = [ /* your config */, flowdelta.configs.recommended(lint) ];
```

Everything is a warning unless `lint.severity` is `"error"`. `lint.paths` limits the rules to some files. The extractor separately warns when an orchestrator calls more than `maxStepsPerOrchestrator` steps.
